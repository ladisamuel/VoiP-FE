import React from 'react';
import { Phone, PhoneOff, User } from 'lucide-react';

export default function IncomingCallPopup({ call, onAccept, onReject }) {
  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-2xl p-8 w-full max-w-sm text-center animate-in fade-in zoom-in duration-200">
        <div className="w-20 h-20 rounded-full bg-gray-700 flex items-center justify-center mx-auto mb-4">
          <User size={40} className="text-gray-400" />
        </div>

        <h2 className="text-xl font-bold mb-1">Incoming Call</h2>
        <p className="text-2xl font-mono text-blue-400 mb-2">{call.from_number}</p>
        <p className="text-sm text-gray-500 mb-8">{call.call_sid}</p>

        <div className="flex gap-4">
          <button
            onClick={onReject}
            className="flex-1 p-4 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 transition-colors flex items-center justify-center gap-2"
          >
            <PhoneOff size={20} />
            Reject
          </button>
          <button
            onClick={onAccept}
            className="flex-1 p-4 rounded-xl bg-green-600 hover:bg-green-700 active:bg-green-800 transition-colors flex items-center justify-center gap-2"
          >
            <Phone size={20} />
            Answer
          </button>
        </div>
      </div>
    </div>
  );
}
