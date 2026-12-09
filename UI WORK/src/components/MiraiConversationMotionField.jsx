import React from 'react';

const STARS = [
  [7, 19, 1.2], [15, 68, 1.6], [22, 34, 1], [29, 82, 1.1],
  [37, 13, 1.4], [44, 58, 1], [52, 27, 1.3], [59, 76, 1.5],
  [67, 18, 1], [73, 48, 1.2], [81, 29, 1.5], [88, 67, 1],
  [94, 39, 1.2], [11, 43, 0.8], [33, 46, 0.8], [64, 60, 0.9],
  [78, 86, 0.8], [91, 14, 0.8],
];

export default function MiraiConversationMotionField({ phase = 'idle' }) {
  return (
    <div className="mirai-conv-motion-field" data-phase={phase} aria-hidden="true">
      <div className="mirai-conv-motion-haze" />
      <svg viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice">
        <g className="mirai-conv-motion-trails">
          <path className="mirai-motion-trail-base trail-a" d="M 980 -120 C 760 110 510 280 480 525 C 450 742 630 818 824 970" />
          <path className="mirai-motion-trail-base trail-b" d="M 890 -100 C 680 132 455 310 435 548 C 418 744 592 824 780 970" />
          <path className="mirai-motion-trail-base trail-c" d="M 1080 -90 C 860 150 604 342 584 572 C 564 766 745 832 910 960" />
          <path className="mirai-motion-trail current-a" d="M 980 -120 C 760 110 510 280 480 525 C 450 742 630 818 824 970" />
          <path className="mirai-motion-trail current-b" d="M 890 -100 C 680 132 455 310 435 548 C 418 744 592 824 780 970" />
          <path className="mirai-motion-trail current-c" d="M 1080 -90 C 860 150 604 342 584 572 C 564 766 745 832 910 960" />
          <path className="mirai-motion-sweep" d="M 235 -130 C 200 140 390 372 625 544 C 785 660 782 818 606 1000" />
        </g>
        <g className="mirai-conv-stars">
          {STARS.map(([x, y, r], index) => (
            <circle
              key={`${x}-${y}`}
              cx={`${x}%`}
              cy={`${y}%`}
              r={r}
              style={{ '--star-delay': `${(index % 7) * -0.62}s` }}
            />
          ))}
        </g>
      </svg>
      <div className="mirai-conv-motion-vignette" />
    </div>
  );
}
