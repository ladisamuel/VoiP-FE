import React from 'react';
import { User } from 'lucide-react';

export default function SMSInbox({ messages }) {
  const grouped = messages.reduce((acc, msg) => {
    const key = msg.from_number;
    if (!acc[key]) acc[key] = [];
    acc[key].push(msg);
    return acc;
  }, {});

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-gray-800">
        <h2 className="font-bold text-lg">Messages</h2>
        <p className="text-sm text-gray-500">{messages.length} total</p>
      </div>

      <div className="flex-1 overflow-y-auto">
        {Object.entries(grouped).map(([from, msgs]) => (
          <div key={from} className="border-b border-gray-800">
            <div className="p-3 bg-gray-800/50 flex items-center gap-2 sticky top-0">
              <User size={16} className="text-gray-400" />
              <span className="font-mono text-sm">{from}</span>
              <span className="ml-auto text-xs bg-blue-600 px-2 py-0.5 rounded-full">
                {msgs.length}
              </span>
            </div>
            <div className="p-2 space-y-2">
              {msgs.map((msg, i) => (
                <div key={i} className="bg-gray-800 rounded-lg p-3">
                  <p className="text-sm">{msg.body}</p>
                  <p className="text-xs text-gray-500 mt-1">
                    {new Date(msg.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ))}

        {messages.length === 0 && (
          <div className="flex items-center justify-center h-40 text-gray-600">
            No messages yet
          </div>
        )}
      </div>
    </div>
  );
}
