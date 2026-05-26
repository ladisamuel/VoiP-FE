import React, { useState, useEffect, useCallback, useRef } from "react";
import { Device } from "@twilio/voice-sdk";
import Dialer from "./components/Dialer";
import IncomingCallPopup from "./components/IncomingCallPopup";
import SMSInbox from "./components/SMSInbox";
import CallLogs from "./components/CallLogs";
import { Phone, MessageSquare, History, Mic } from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "";
const WS_URL = import.meta.env.VITE_WS_URL || "ws://localhost:8000/ws/voip/";

export default function App() {
  const [activeTab, setActiveTab] = useState("dialer");
  const [initialized, setInitialized] = useState(false);

  const [device, setDevice] = useState(null);
  const [connection, setConnection] = useState(null);
  const [callState, setCallState] = useState("IDLE");
  const [incomingCall, setIncomingCall] = useState(null);
  const [systemState, setSystemState] = useState({});
  const [messages, setMessages] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pendingOutbound, setPendingOutbound] = useState(false);
  const [pendingIncomingBridge, setPendingIncomingBridge] = useState(false);
  const ws = useRef(null);
  const pingInterval = useRef(null);
  const silenceMonitor = useRef(null);

  useEffect(() => {
    fetchLogs();
    fetchMessages();
  }, []);

  const fetchLogs = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/call/logs/`);
      const data = await res.json();
      setLogs(data);
    } catch (e) {
      console.error("Failed to fetch logs", e);
    }
  };

  const fetchMessages = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/sms/inbox/`);
      const data = await res.json();
      setMessages(data);
    } catch (e) {
      console.error("Failed to fetch SMS", e);
    }
  };

  // WebSocket
  useEffect(() => {
    const connectWs = () => {
      const socket = new WebSocket(WS_URL);

      socket.onopen = () => {
        pingInterval.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ action: "ping" }));
          }
        }, 10000);
      };

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleWsEvent(data);
      };

      socket.onclose = () => {
        clearInterval(pingInterval.current);
        setTimeout(connectWs, 3000);
      };

      socket.onerror = (err) => {
        console.error("WS error", err);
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
      case "state_update":
        setSystemState(payload);
        break;
      case "incoming_call":
        setIncomingCall(payload);
        setCallState("RINGING_IN");
        break;
      case "call_accepted":
        setIncomingCall(null);
        setCallState("IN_CALL");
        break;
      case "call_rejected":
      case "call_missed":
      case "call_ended":
        setIncomingCall(null);
        setConnection(null);
        setPendingOutbound(false);
        setPendingIncomingBridge(false);
        setCallState("IDLE");
        stopSilenceMonitor();
        fetchLogs();
        break;
      case "sms_received":
        setMessages((prev) => [payload, ...prev]);
        break;
      case "outbound_initiated":
        if (!payload.approved) {
          setPendingOutbound(false);
          setCallState("IDLE");
          alert(`Call rejected: ${payload.error}`);
        }
        break;
      default:
        break;
    }
  };

  // Twilio Device
  useEffect(() => {
    const setupDevice = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/token/`);
        const data = await res.json();

        const newDevice = new Device(data.token, {
          debug: true,
          edge: "ashburn",
        });

        newDevice.on("registered", () => {
          console.log("Twilio device registered");
        });

        newDevice.on("incoming", (call) => {
          handleIncomingConnection(call);
        });

        await newDevice.register();
        setDevice(newDevice);
      } catch (e) {
        console.error("Device setup failed", e);
      }
    };

    setupDevice();

    return () => {
      if (device) device.destroy();
    };
  }, []);

  const handleIncomingConnection = (call) => {
    setConnection(call);

    if (pendingOutbound) {
      setPendingOutbound(false);
      call.accept();
      setCallState("RINGING_OUT");
    } else if (pendingIncomingBridge) {
      setPendingIncomingBridge(false);
      call.accept();
      setCallState("IN_CALL");
    } else {
      call.reject();
      return;
    }

    call.on("accept", () => {
      setCallState("IN_CALL");
      startSilenceMonitor(call);
    });

    call.on("disconnect", () => {
      setCallState("IDLE");
      setConnection(null);
      stopSilenceMonitor();
      fetchLogs();
    });

    call.on("cancel", () => {
      setPendingOutbound(false);
      setPendingIncomingBridge(false);
      setCallState("IDLE");
      setConnection(null);
      stopSilenceMonitor();
    });
  };

  const startCall = async (number) => {
    if (callState !== "IDLE") {
      alert("System is busy");
      return;
    }
    setPendingOutbound(true);
    setCallState("RINGING_OUT");
    ws.current?.send(
      JSON.stringify({ action: "start_outbound_call", to: number }),
    );

    setTimeout(() => {
      setPendingOutbound((prev) => {
        if (prev) {
          alert("Call initiation timeout");
          setCallState("IDLE");
          return false;
        }
        return prev;
      });
    }, 10000);
  };

  const acceptIncoming = () => {
    if (!incomingCall) return;
    setPendingIncomingBridge(true);
    setIncomingCall(null);
    ws.current?.send(
      JSON.stringify({
        action: "accept_incoming",
        call_sid: incomingCall.call_sid,
      }),
    );
  };

  const rejectIncoming = () => {
    if (!incomingCall) return;
    ws.current?.send(
      JSON.stringify({
        action: "reject_incoming",
        call_sid: incomingCall.call_sid,
      }),
    );
    setIncomingCall(null);
    setCallState("IDLE");
  };

  const hangup = () => {
    if (connection) {
      connection.disconnect();
    }
    ws.current?.send(JSON.stringify({ action: "hangup" }));
    setCallState("IDLE");
    setConnection(null);
    setPendingOutbound(false);
    setPendingIncomingBridge(false);
    stopSilenceMonitor();
  };

  // Silence monitor
  const startSilenceMonitor = (call) => {
    const pc = call._mediaHandler?.peerConnection || call.mediaStream?._pc;
    if (!pc) return;

    let lastBytes = 0;
    let silenceTimer = null;

    const check = async () => {
      try {
        const stats = await pc.getStats();
        let currentBytes = 0;
        stats.forEach((report) => {
          if (report.type === "inbound-rtp" && report.kind === "audio") {
            currentBytes = report.bytesReceived;
          }
        });

        if (currentBytes === lastBytes) {
          if (!silenceTimer) {
            silenceTimer = setTimeout(() => {
              console.log("Silence detected, hanging up");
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
        <div
          className={`w-3 h-3 rounded-full ${
            systemState.browser_connected ? "bg-green-500" : "bg-red-500"
          }`}
        />
      </div>

      <div className="flex-1 overflow-hidden">
        {activeTab === "dialer" && (
          <Dialer
            onCall={startCall}
            onHangup={hangup}
            callState={callState}
            systemState={systemState}
          />
        )}
        {activeTab === "sms" && <SMSInbox messages={messages} />}
        {activeTab === "logs" && <CallLogs logs={logs} />}
      </div>

      {callState === "RINGING_IN" && incomingCall && (
        <IncomingCallPopup
          call={incomingCall}
          onAccept={acceptIncoming}
          onReject={rejectIncoming}
        />
      )}

      <div className="flex border-t border-gray-800">
        <button
          onClick={() => setActiveTab("dialer")}
          className={`flex-1 p-3 flex flex-col items-center gap-1 ${
            activeTab === "dialer" ? "text-blue-400" : "text-gray-500"
          }`}
        >
          <Phone size={20} />
          <span className="text-xs">Dialer</span>
        </button>
        <button
          onClick={() => setActiveTab("sms")}
          className={`flex-1 p-3 flex flex-col items-center gap-1 ${
            activeTab === "sms" ? "text-blue-400" : "text-gray-500"
          }`}
        >
          <MessageSquare size={20} />
          <span className="text-xs">SMS</span>
        </button>
        <button
          onClick={() => setActiveTab("logs")}
          className={`flex-1 p-3 flex flex-col items-center gap-1 ${
            activeTab === "logs" ? "text-blue-400" : "text-gray-500"
          }`}
        >
          <History size={20} />
          <span className="text-xs">Logs</span>
        </button>
      </div>
    </div>
  );
}
