import React, { useState, useEffect, useRef } from 'react';
import { Device } from '@twilio/voice-sdk';
import Dialer from './components/Dialer';
import IncomingCallPopup from './components/IncomingCallPopup';
import SMSInbox from './components/SMSInbox';
import CallLogs from './components/CallLogs';
import { Phone, MessageSquare, History, RotateCcw } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || '';

const rawWsUrl = import.meta.env.VITE_WS_URL;
let WS_URL;
if (rawWsUrl) {
  WS_URL = rawWsUrl;
} else if (API_BASE) {
  const apiUrl = new URL(API_BASE);
  const protocol = apiUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  WS_URL = `${protocol}//${apiUrl.host}/ws/voip/`;
} else {
  WS_URL = 'ws://localhost:8000/ws/voip/';
}

console.log('[VOIP] API Base:', API_BASE);
console.log('[VOIP] WebSocket URL:', WS_URL);

export default function App() {
  const [activeTab, setActiveTab] = useState('dialer');
  const [device, setDevice] = useState(null);
  const [connection, setConnection] = useState(null);
  const [callState, setCallState] = useState('IDLE');
  const [incomingCall, setIncomingCall] = useState(null);
  const [systemState, setSystemState] = useState({});
  const [messages, setMessages] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pendingOutbound, setPendingOutbound] = useState(false);
  const [pendingIncomingBridge, setPendingIncomingBridge] = useState(false);
  const ws = useRef(null);
  const pingInterval = useRef(null);
  const silenceMonitor = useRef(null);
  const deviceRef = useRef(null);
  const outboundTimeout = useRef(null);

  useEffect(() => {
    fetchLogs();
    fetchMessages();
    // Reset any stuck state on page load
    resetServerState();
  }, []);

  const fetchLogs = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/call/logs/`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setLogs(data);
    } catch (e) {
      console.error('[VOIP] Failed to fetch logs:', e);
    }
  };

  const fetchMessages = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/sms/inbox/`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setMessages(data);
    } catch (e) {
      console.error('[VOIP] Failed to fetch SMS:', e);
    }
  };

  const resetServerState = async () => {
    try {
      await fetch(`${API_BASE}/api/call/reset/`, { method: 'POST' });
      console.log('[VOIP] Server state reset');
    } catch (e) {
      console.error('[VOIP] Reset failed:', e);
    }
  };

  // WebSocket
  useEffect(() => {
    const connectWs = () => {
      console.log('[VOIP] Connecting WebSocket:', WS_URL);
      const socket = new WebSocket(WS_URL);
      
      socket.onopen = () => {
        console.log('[VOIP] WebSocket connected');
        pingInterval.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ action: 'ping' }));
          }
        }, 10000);
      };

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        console.log('[VOIP] WS message:', data.event_type, data.payload);
        handleWsEvent(data);
      };

      socket.onclose = (e) => {
        console.log('[VOIP] WebSocket closed:', e.code, e.reason);
        clearInterval(pingInterval.current);
        setTimeout(connectWs, 3000);
      };

      socket.onerror = (err) => {
        console.error('[VOIP] WS error:', err);
      };

      ws.current = socket;
    };

    connectWs();
    return () => {
      clearInterval(pingInterval.current);
      if (ws.current) ws.current.close();
    };
  }, []);

  const handleWsEvent = (data) => {
    const { event_type, payload } = data;
    
    switch (event_type) {
      case 'state_update':
        setSystemState(payload);
        break;
      case 'incoming_call':
        setIncomingCall(payload);
        setCallState('RINGING_IN');
        break;
      case 'call_accepted':
        setIncomingCall(null);
        setCallState('IN_CALL');
        break;
      case 'call_rejected':
      case 'call_missed':
      case 'call_ended':
        setIncomingCall(null);
        setConnection(null);
        setPendingOutbound(false);
        setPendingIncomingBridge(false);
        setCallState('IDLE');
        stopSilenceMonitor();
        if (outboundTimeout.current) {
          clearTimeout(outboundTimeout.current);
          outboundTimeout.current = null;
        }
        fetchLogs();
        break;
      case 'sms_received':
        setMessages(prev => [payload, ...prev]);
        break;
      case 'outbound_initiated':
        if (!payload.approved) {
          setPendingOutbound(false);
          setCallState('IDLE');
          if (outboundTimeout.current) {
            clearTimeout(outboundTimeout.current);
            outboundTimeout.current = null;
          }
          alert(`Call rejected: ${payload.error}`);
        }
        break;
      default:
        break;
    }
  };

  const ensureDevice = async () => {
    if (deviceRef.current) return deviceRef.current;
    
    await navigator.mediaDevices.getUserMedia({ audio: true });
    
    const res = await fetch(`${API_BASE}/api/token/`);
    if (!res.ok) throw new Error(`Token fetch failed: ${res.status}`);
    const data = await res.json();
    
    console.log('[VOIP] Token received:', data.token?.substring(0, 20) + '...');
    
    const newDevice = new Device(data.token, {
      logLevel: 1,
      edge: 'roaming',
    });
    
    newDevice.on('registered', () => {
      console.log('[VOIP] Twilio device registered');
    });
    
    newDevice.on('error', (error) => {
      console.error('[VOIP] Device error:', error.code, error.message);
    });
    
    newDevice.on('incoming', (call) => {
      console.log('[VOIP] Twilio incoming call received');
      handleIncomingConnection(call);
    });
    
    await newDevice.register();
    deviceRef.current = newDevice;
    setDevice(newDevice);
    
    await new Promise(r => setTimeout(r, 1500));
    
    return newDevice;
  };

  const handleIncomingConnection = (call) => {
    console.log('[VOIP] Handling incoming connection, pendingOutbound:', pendingOutbound, 'pendingIncomingBridge:', pendingIncomingBridge);
    setConnection(call);
    
    if (pendingOutbound) {
      setPendingOutbound(false);
      call.accept();
      setCallState('RINGING_OUT');
    } else if (pendingIncomingBridge) {
      setPendingIncomingBridge(false);
      call.accept();
      setCallState('IN_CALL');
    } else {
      console.log('[VOIP] No pending call, rejecting');
      call.reject();
      return;
    }
    
    call.on('accept', () => {
      console.log('[VOIP] Call accepted');
      setCallState('IN_CALL');
      startSilenceMonitor(call);
    });
    
    call.on('disconnect', () => {
      console.log('[VOIP] Call disconnected');
      setCallState('IDLE');
      setConnection(null);
      stopSilenceMonitor();
      fetchLogs();
    });
    
    call.on('cancel', () => {
      console.log('[VOIP] Call cancelled');
      setPendingOutbound(false);
      setPendingIncomingBridge(false);
      setCallState('IDLE');
      setConnection(null);
      stopSilenceMonitor();
    });
  };

  const startCall = async (number) => {
    if (callState !== 'IDLE') {
      alert('System is busy');
      return;
    }
    try {
      await ensureDevice();
    } catch (e) {
      console.error('[VOIP] Device init failed:', e);
      alert('Microphone access is required for calls. Please allow permission and try again.');
      return;
    }
    
    setPendingOutbound(true);
    setCallState('RINGING_OUT');
    ws.current?.send(JSON.stringify({ action: 'start_outbound_call', to: number }));
    
    outboundTimeout.current = setTimeout(() => {
      console.log('[VOIP] Outbound bridge timeout, resetting state');
      setPendingOutbound(false);
      setCallState('IDLE');
      ws.current?.send(JSON.stringify({ action: 'hangup' }));
    }, 20000);
  };

  const acceptIncoming = async () => {
    if (!incomingCall) return;
    try {
      await ensureDevice();
    } catch (e) {
      alert('Microphone access required');
      return;
    }
    setPendingIncomingBridge(true);
    setIncomingCall(null);
    ws.current?.send(JSON.stringify({
      action: 'accept_incoming',
      call_sid: incomingCall.call_sid
    }));
  };

  const rejectIncoming = () => {
    if (!incomingCall) return;
    ws.current?.send(JSON.stringify({
      action: 'reject_incoming',
      call_sid: incomingCall.call_sid
    }));
    setIncomingCall(null);
    setCallState('IDLE');
  };

  const hangup = () => {
    if (connection) {
      connection.disconnect();
    }
    ws.current?.send(JSON.stringify({ action: 'hangup' }));
    setCallState('IDLE');
    setConnection(null);
    setPendingOutbound(false);
    setPendingIncomingBridge(false);
    stopSilenceMonitor();
    if (outboundTimeout.current) {
      clearTimeout(outboundTimeout.current);
      outboundTimeout.current = null;
    }
  };

  const startSilenceMonitor = (call) => {
    const pc = call._mediaHandler?.peerConnection || call.mediaStream?._pc;
    if (!pc) return;
    
    let lastBytes = 0;
    let silenceTimer = null;
    
    const check = async () => {
      try {
        const stats = await pc.getStats();
        let currentBytes = 0;
        stats.forEach(report => {
          if (report.type === 'inbound-rtp' && report.kind === 'audio') {
            currentBytes = report.bytesReceived;
          }
        });
        
        if (currentBytes === lastBytes) {
          if (!silenceTimer) {
            silenceTimer = setTimeout(() => {
              console.log('[VOIP] Silence detected, hanging up');
              hangup();
            }, 10000);
          }
        } else {
          if (silenceTimer) {
            clearTimeout(silenceTimer);
            silenceTimer = null;
          }
          lastBytes = currentBytes;
        }
      } catch (e) {}
    };
    
    const interval = setInterval(check, 1000);
    silenceMonitor.current = () => {
      clearInterval(interval);
      if (silenceTimer) clearTimeout(silenceTimer);
    };
  };

  const stopSilenceMonitor = () => {
    if (silenceMonitor.current) {
      silenceMonitor.current();
      silenceMonitor.current = null;
    }
  };

  return (
    <div className="max-w-md mx-auto min-h-screen bg-gray-900 text-white flex flex-col">
      <div className="p-4 border-b border-gray-800 flex justify-between items-center">
        <h1 className="text-lg font-bold">VOIP</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={resetServerState}
            className="p-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-400"
            title="Reset stuck state"
          >
            <RotateCcw size={16} />
          </button>
          <div className={`w-3 h-3 rounded-full ${systemState.browser_connected ? 'bg-green-500' : 'bg-red-500'}`} />
          <span className="text-xs text-gray-500">
            {systemState.browser_connected ? 'Online' : 'Offline'}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        {activeTab === 'dialer' && (
          <Dialer 
            onCall={startCall}
            onHangup={hangup}
            callState={callState}
            systemState={systemState}
          />
        )}
        {activeTab === 'sms' && (
          <SMSInbox messages={messages} />
        )}
        {activeTab === 'logs' && (
          <CallLogs logs={logs} />
        )}
      </div>

      {callState === 'RINGING_IN' && incomingCall && (
        <IncomingCallPopup
          call={incomingCall}
          onAccept={acceptIncoming}
          onReject={rejectIncoming}
        />
      )}

      <div className="flex border-t border-gray-800">
        <button
          onClick={() => setActiveTab('dialer')}
          className={`flex-1 p-3 flex flex-col items-center gap-1 ${activeTab === 'dialer' ? 'text-blue-400' : 'text-gray-500'}`}
        >
          <Phone size={20} />
          <span className="text-xs">Dialer</span>
        </button>
        <button
          onClick={() => setActiveTab('sms')}
          className={`flex-1 p-3 flex flex-col items-center gap-1 ${activeTab === 'sms' ? 'text-blue-400' : 'text-gray-500'}`}
        >
          <MessageSquare size={20} />
          <span className="text-xs">SMS</span>
        </button>
        <button
          onClick={() => setActiveTab('logs')}
          className={`flex-1 p-3 flex flex-col items-center gap-1 ${activeTab === 'logs' ? 'text-blue-400' : 'text-gray-500'}`}
        >
          <History size={20} />
          <span className="text-xs">Logs</span>
        </button>
      </div>
    </div>
  );
}