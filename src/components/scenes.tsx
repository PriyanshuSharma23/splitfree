import type { Theme } from '../domain'

export function Scene({ theme }: { theme: Theme }) {
  return (
    <svg className="cover-art" viewBox="0 0 320 116" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {theme === 'travel' ? (
        <>
          <circle cx="228" cy="36" r="23" fill="#ffecad" />
          <path fill="#85c7c4" d="M0 74 Q55 40 101 69 T200 65 T320 50V116H0Z" />
          <path fill="#3eaba8" d="M0 78H320V116H0Z" />
          <path fill="#ffe1a9" d="M0 83 Q144 83 177 101 T320 99V116H0Z" />
          <path stroke="#d5f6eb" strokeWidth="2" d="M115 84h33m27 4h46m38-5h39m-81 11h25" />
          <path stroke="#235e53" strokeWidth="6" fill="none" d="M53 116Q59 49 96 32" />
          <path
            fill="#23665b"
            d="M94 34Q57 6 37 36Q66 26 94 34Q64 38 63 63Q82 44 94 34Q116 42 124 62Q128 39 94 34Q128 14 145 32Q124 3 94 34Q101 11 78 2Q88 15 94 34"
          />
        </>
      ) : theme === 'home' ? (
        <>
          <circle cx="117" cy="38" r="23" fill="#fff1c3" />
          <path fill="#eeb498" d="M0 90L48 60L120 95L236 57L320 90V116H0Z" />
          {[100, 184, 250].map((x, i) => (
            <g key={x} transform={'translate(' + x + ' ' + [51, 26, 58][i] + ')'}>
              <path fill={['#ffe8bf', '#fff0d9', '#f9c395'][i]} d="M0 88V20L32 0L64 20V92Z" />
              <path fill="#ae5841" d="M-8 23L32 -6L72 23H61L32 3L3 23Z" />
              <path fill="#785447" d="M17 32h10v13H17zm22 0h10v13H39zM26 57h14v34H26Z" />
            </g>
          ))}
          <path fill="#88946c" d="M0 105Q45 62 91 110Q156 104 202 116H0Z" />
        </>
      ) : (
        <>
          <circle cx="226" cy="63" r="71" fill="#ffffff40" />
          <ellipse fill="#43347230" cx="195" cy="101" rx="105" ry="9" />
          {[119, 201].map((x, i) => (
            <g
              key={x}
              transform={'translate(' + x + ' ' + (i ? 30 : 43) + ') rotate(' + (i ? 8 : -7) + ' 30 40)'}
            >
              <rect
                x="42"
                y="13"
                width="36"
                height="30"
                rx="14"
                fill="none"
                stroke={i ? '#8363bb' : '#d9884d'}
                strokeWidth="9"
              />
              <path d="M0 6H60V36Q60 63 30 63T0 36Z" fill={i ? '#9673ce' : '#ffb66a'} />
              <ellipse cx="30" cy="6" rx="30" ry="7" fill="#fff3d8" />
              <ellipse cx="30" cy="7" rx="25" ry="5" fill="#754334" />
              <path
                d="M22 -4q-8 -7 0 -15m14 15q-8 -7 0 -15"
                fill="none"
                stroke="white"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          ))}
        </>
      )}
    </svg>
  )
}
