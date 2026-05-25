import React from 'react';
import { PhoneIncoming, PhoneOutgoing, PhoneMissed, Clock } from 'lucide-react';

export default function CallLogs({ logs }) {
  const getIcon = (log) => {
    if (log.status === 'missed' || log.status === 'rejected') 
      return <PhoneMissed size={16} className="text-red-400" />;
    if (log.direction === 'inbound') 
      return <PhoneIncoming size={16} className="text-green-400" />;
    return <PhoneOutgoing size={16} className="text-blue-400" />;
  };

  const getStatusColor = (status) => {
    if (status === 'completed') return 'text-green-400';
    if (['missed', 'rejected', 'failed'].includes(status)) return 'text-red-400';
    return 'text-yellow-400';
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-gray-800">
        <h2 className="font-bold text-lg">Call History</h2>
        <p className="text-sm text-gray-500">{logs.length} calls</p>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="divide-y divide-gray-800">
          {logs.map((log) => (
            <div key={log.call_sid} className="p-4 flex items-center gap-3 hover:bg-gray-800/50 transition-colors">
              <div className="w-10 h-10 rounded-full bg-gray-800 flex items-center justify-center shrink-0">
                {getIcon(log)}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm truncate">
                    {log.direction === 'inbound' ? log.from_number : log.to_number}
                  </span>
                  <span className={`text-xs capitalize ${getStatusColor(log.status)}`}>
                    {log.status}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-gray-500 mt-1">
                  <span className="flex items-center gap-1">
                    <Clock size={12} />
                    {log.duration ? `${log.duration}s` : '-'}
                  </span>
                  <span>{new Date(log.created_at).toLocaleString()}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {logs.length === 0 && (
          <div className="flex items-center justify-center h-40 text-gray-600">
            No calls yet
          </div>
        )}
      </div>
    </div>
  );
}
