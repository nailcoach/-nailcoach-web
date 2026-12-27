type SymbolName = "file" | "chat" | "practice" | "upRight" | "right" | "back" | "plus" | "minus" | "book";

export function SymbolIcon({ name }: { name: SymbolName }) {
  return (
    <svg className="mentor-icon" viewBox="0 0 24 24" aria-hidden="true">
      {name === "file" && <>
        <path d="M4 20a3 3 0 0 1 0-4.25L15.75 4a3 3 0 0 1 4.25 4.25L8.25 20A3 3 0 0 1 4 20Z" />
        <path d="m6.8 13 4.2 4.2m-1.7-6.7 4.2 4.2M4 4v5M1.5 6.5h5M19 15v6m-3-3h6" />
      </>}
      {name === "chat" && <>
        <path d="M14.5 15.5H9L4 19v-4.5c-1.2-1-1.8-2.8-1.8-5C2.2 5.8 4 4 7.6 4h6.9c3 0 4.7 2 4.7 5.5s-1.7 6-4.7 6Z" />
        <path d="M12 18.5h4.8L21 21v-4a4.3 4.3 0 0 0 1-3.2M7 8.2h7.2M7 11.4h4.1" />
      </>}
      {name === "practice" && <>
        <path d="M8 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
        <rect x="8" y="2" width="8" height="5" rx="2" />
        <path d="m8.5 13.3 2.5 2.5 4.8-5" />
      </>}
      {name === "upRight" && <path d="M5 19 19 5M6 5h13v13" />}
      {name === "right" && <path d="M3.5 12h17M14 5.5l6.5 6.5-6.5 6.5" />}
      {name === "back" && <path d="M20.5 12h-17M10 5.5 3.5 12l6.5 6.5" />}
      {name === "plus" && <path d="M4 12h16M12 4v16" />}
      {name === "minus" && <path d="M4 12h16" />}
      {name === "book" && <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14" />}
    </svg>
  );
}

export function MentorMark() {
  return (
    <span className="mentor-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="currentColor">
        <path d="M22 5C24 18 26 22 39 24 26 26 24 30 22 43 20 30 18 26 5 24 18 22 20 18 22 5Z" />
        <path d="M36 4q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8ZM10 31q1 4 5 5-4 1-5 5-1-4-5-5 4-1 5-5Z" />
      </svg>
    </span>
  );
}

export function Ribbon() {
  return (
    <svg className="mentor-ribbon" aria-hidden="true" viewBox="0 0 1500 610" preserveAspectRatio="none">
      <defs>
        <linearGradient id="mentor-thread" x1="0%" x2="100%" y1="0%" y2="15%">
          <stop stopColor="#f3cfb0" stopOpacity=".62" />
          <stop offset=".32" stopColor="#d89490" stopOpacity=".29" />
          <stop offset=".58" stopColor="#ebbb96" stopOpacity=".65" />
          <stop offset="1" stopColor="#f4cfb2" stopOpacity=".3" />
        </linearGradient>
      </defs>
      <g stroke="url(#mentor-thread)" fill="none" strokeWidth=".85">
        {Array.from({ length: 38 }, (_, i) => (
          <path key={i} d={`M-20 ${256 + i * 7} C 325 ${730 - i * 10} 563 ${545 + i * 8} 874 ${322 + i * 4} S 1372 ${-132 + i * 12} 1520 ${117 + i * 8}`} />
        ))}
      </g>
    </svg>
  );
}
