export type LogTone = 'info' | 'warn' | 'danger';

export interface LogEntry {
  id: number;
  time: string;
  text: string;
  tone: LogTone;
}

export default function FlightLog({ entries }: { entries: LogEntry[] }) {
  const visible = entries.slice(-7);
  return (
    <aside className="dsv-log" aria-label="旅行日志">
      <header className="dsv-log__head">
        <span className="dsv-log__dot" aria-hidden="true" />
        <span className="dsv-log__title">旅行日志</span>
        <i aria-hidden="true" />
        <span className="dsv-log__en">TRAVEL LOG</span>
        <span className="dsv-log__count">{String(entries.length).padStart(2, '0')}</span>
      </header>
      <ol className="dsv-log__list" aria-live="polite" aria-relevant="additions">
        {visible.map((entry, index) => (
          <li key={entry.id} className={`dsv-log__item is-${entry.tone} ${index < visible.length - 3 ? 'is-old' : ''}`}>
            <time>[{entry.time}]</time>
            <span>{entry.text}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
