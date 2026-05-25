import React, { useState } from 'react';
import { Phone, PhoneOff, Delete } from 'lucide-react';

export default function Dialer({ onCall, onHangup, callState, systemState }) {
  const [number, setNumber] = useState('');

  const isBusy = callState === 'IN_CALL' || callState === 'RINGING_OUT' || callState === 'RINGING_IN';
  const canCall = callState === 'IDLE' && systemState.browser_connected && systemState.status !== 'busy';

  const handleDigit = (digit) => {
    if (isBusy) return;
    setNumber(prev => prev + digit);
  };

  const handleDelete = () => {
    setNumber(prev => prev.slice(0, -1));
  };

  const handleCall = () => {
    if (!number) return;
    onCall(number);
  };

  return (
    <div className="flex flex-col h-full ">
      <div className="flex-1 flex items-center justify-center ">
        <div className="text-3xl font-mono trackingwider">
          {number || <span className="text-gray-600">Enter number</span>}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-4 items-center">
        {['1','2','3','4','5','6','7','8','9','*','0','#'].map(digit => (
          <button
            key={digit}
            onClick={() => handleDigit(digit)}
            disabled={isBusy}
            className="aspectsquare p-4 rounded-full bg-gray-800 text-xl font-semibold hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed active:bg-gray-600 transition-colors"
          >
            {digit}
          </button>
        ))}
      </div>

      <div className="flex gap-3">
        <button
          onClick={handleDelete}
          disabled={!number || isBusy}
          className="flex-1 p-4 rounded-xl bg-gray-800 hover:bg-gray-700 disabled:opacity-50"
        >
          <Delete size={24} className="mx-auto" />
        </button>

        {callState === 'IN_CALL' || callState === 'RINGING_OUT' ? (
          <button
            onClick={onHangup}
            className="flex-[2] p-4 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 transition-colors"
          >
            <PhoneOff size={24} className="mx-auto" />
          </button>
        ) : (
          <button
            onClick={handleCall}
            disabled={!canCall || !number}
            className="flex-[2] p-4 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed active:bg-green-800 transition-colors"
          >
            <Phone size={24} className="mx-auto" />
          </button>
        )}
      </div>

      <div className="mt-4  text-center text-sm text-gray-500">
        {callState === 'IDLE' && 'Ready'}
        {callState === 'RINGING_OUT' && 'Calling...'}
        {callState === 'RINGING_IN' && 'Incoming call'}
        {callState === 'IN_CALL' && 'In call'}
      </div>
    </div>
  );
}
