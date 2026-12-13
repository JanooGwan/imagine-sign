import type { Mode, Vector } from '@inky/shared/types'
import { INK_COLOR } from '../ink/export'

// Each sheet has a slightly different overhang. The fold pinches in at both ends.
export function Binding() {
  return <svg className="binding" aria-hidden="true" viewBox="0 0 1504 914" overflow="visible">
    <defs>
      <path id="sheet" d="M752 22 C775 4 808 0 865 0 Q1150 -1 1430 0 C1470 0 1490 23 1490 63
        Q1492 443 1490 833 C1490 878 1469 895 1429 895 Q1175 894 830 895 Q771 891 752 909
        Q733 891 674 895 Q329 894 75 895 C35 895 14 878 14 833 Q12 443 14 63 C14 23 34 0 74 0
        Q354 -1 639 0 C696 0 729 4 752 22Z" />
      <linearGradient id="crease">
        <stop stopColor="#9c743e" stopOpacity="0" />
        <stop offset=".38" stopColor="#986836" stopOpacity=".12" />
        <stop offset=".488" stopColor="#926235" stopOpacity=".19" />
        <stop offset=".5" stopColor="#926235" stopOpacity=".32" />
        <stop offset=".516" stopColor="#926235" stopOpacity=".16" />
        <stop offset=".62" stopColor="#986836" stopOpacity=".08" />
        <stop offset="1" stopColor="#9c743e" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="edges">
        <stop stopColor="#dccbb6" />
        <stop offset=".02" stopColor="#a6927b" />
        <stop offset=".045" stopColor="#d2bea4" />
        <stop offset=".454" stopColor="#c3b09a" />
        <stop offset=".5" stopColor="#958169" />
        <stop offset=".544" stopColor="#c8b49b" />
        <stop offset=".95" stopColor="#cfbda6" />
        <stop offset=".98" stopColor="#ae9a83" />
        <stop offset="1" stopColor="#ddcfbb" />
      </linearGradient>
    </defs>
    <g fill="url(#edges)" stroke="#988570" strokeWidth="1.5">
      {[5, 4, 3, 2, 1].map(i =>
        <g key={i} transform={`translate(${-i * 2.7} ${i * 1.7}) scale(${1 + .0036 * i} ${1 + .0024 * i})`}>
          <use href="#sheet" />
          <use href="#sheet" y="-2" fill="#f3e7d4" stroke="#ecdeca" />
        </g>)}
    </g>
    <use href="#sheet" className="paper" stroke="#b5a288" strokeWidth="2" />
    <clipPath id="pages"><use href="#sheet" /></clipPath>
    <rect x="676" width="152" height="912" fill="url(#crease)" clipPath="url(#pages)" />
  </svg>
}

export function Mascot({ wink }: { wink: boolean }) {
  return <svg className="mascot" aria-hidden="true" viewBox="0 0 136 188" fill="none"
    stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <path strokeWidth="4.2" d="M98 57 C80 35 53 35 35 51 C14 68 3 96 4 125
      C6 161 32 184 65 183 C99 182 121 156 122 122 C123 100 113 73 98 57Z" />
    <g fill="currentColor" stroke="none">
      <ellipse cx="43" cy="101" rx="4.55" ry="4.9" />
      {!wink && <ellipse cx="81" cy="100" rx="4.65" ry="4.8" />}
      <path d="M51 117 C50 114 54 113 55 115 Q63 122 71 114 C73 112 76 114 74 117 Q63 127 51 117" />
    </g>
    {wink && <path d="M88 93 L76 100 89 106 M76 100 L88 100" strokeWidth="3.2" />}
    <path d="M27 115 L33 111 M29 119 L34 115 M92 110 L97 107 M94 114 L99 110" strokeWidth="1.8" />
    <path d="M91 42 Q95 32 98 22 Q114 17 131 5 Q123 26 122 39 Q113 42 103 53Z" strokeWidth="3.6" />
    <path d="M130 6 L109 31" strokeWidth="1.9" />
    <circle cx="109" cy="31" r="2.6" fill="currentColor" />
    <path d="M82 47 L87 40 106 54 101 61Z" fill="currentColor" strokeWidth="2.7" />
    <path d="M89 43 L104 54" stroke="#fbf5eb" strokeWidth="1.55" />
  </svg>
}

export function Seal() {
  return <svg className="seal" aria-hidden="true" viewBox="0 0 190 194" fill="none" stroke="currentColor">
    <path d="M95 5 C145 4 186 44 186 97 C186 145 147 189 96 189
      C46 189 4 144 5 97 C6 47 46 5 95 5Z" strokeWidth="2.5" />
    <path d="M94 17 C138 16 175 53 174 98 C173 140 139 177 95 177
      C52 177 17 138 17 96 C18 55 51 18 94 17Z" strokeWidth="1.15" strokeDasharray="4 7.8" strokeLinecap="round" />
  </svg>
}

const star = 'M13 1 Q14 14 25 15 Q14 16 13 30 Q12 16 1 15 Q12 14 13 1Z'

export function Sparkle() {
  return <svg aria-hidden="true" viewBox="0 0 26 31" fill="none" stroke="currentColor" strokeWidth="2.2">
    <path d={star} strokeLinejoin="round" />
  </svg>
}

export function Symbol({ mode }: { mode: Mode }) {
  return <svg aria-hidden="true" viewBox="0 0 100 76" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
    {mode === 'script' && <>
      <path d="M28 59 Q27 44 38 31 L37 35 Q42 26 47 23 L46 27 Q56 11 79 6
        Q83 5 80 8 L69 23 63 27 68 26 Q64 34 54 38 L60 37 Q55 44 46 47 L51 47 Q41 55 28 59Z" />
      <path d="M20 73 Q33 43 63 19 Q35 45 22 74Z" fill="currentColor" strokeWidth="1" />
    </>}
    {mode === 'design' && <path strokeWidth="2.55" d="M40 52 C54 42 68 14 39 24
      C17 31 -7 70 17 60 Q49 39 62 39 Q73 37 65 43 Q68 41 78 39 L93 34" />}
    {mode === 'ai' && <>
      <path d={star} transform="translate(21 30)" />
      <path d={star} transform="translate(48 10) scale(.84)" strokeWidth="2.4" />
      <path d={star} transform="translate(63 40) scale(.74)" strokeWidth="2.7" />
    </>}
  </svg>
}

export function Underline({ double = false }: { double?: boolean }) {
  return <svg aria-hidden="true" className="underline" viewBox="0 0 100 16" preserveAspectRatio="none" fill="currentColor">
    {double
      ? <path d="M3 7 Q65 -1 97 1 Q101 2 98 4 Q66 2 3 10 Q0 10 3 7 M3 14 Q68 4 97 9 Q101 10 98 12 Q64 9 4 16 Q0 17 3 14" />
      : <path d="M1 7 Q15 9 27 6 T54 6 Q74 4 98 6 Q101 8 99 11 C56 8 41 13 29 11 Q23 10 1 12 Q0 10 1 7" />}
  </svg>
}

export function Arrow() {
  return <svg aria-hidden="true" viewBox="0 0 19 32" fill="currentColor">
    <path d="M15 1 Q17 0 18 3 L5 17 L18 29 Q18 32 15 31 L1 18 Q0 17 1 15Z" />
  </svg>
}

export function Signature({ vector, label }: { vector: Vector; label: string }) {
  return <svg role="img" aria-label={label} viewBox={vector.box.join(' ')} fill={INK_COLOR}>
    {vector.d.map((d, i) => <path key={i} d={d} />)}
  </svg>
}

// These illustrations are only placeholders. User-generated previews use the export paths.
export function Sample({ korean, label }: { korean: boolean; label: string }) {
  return korean
    ? <svg role="img" aria-label={label} viewBox="0 0 520 286" fill="currentColor">
      <path d="M34 117 C23 111 128 44 158 54 C176 60 140 96 9 254 Q5 257 5 251
        C118 111 169 58 154 58 C126 56 54 96 36 117Z
        M168 126 Q188 55 218 16 Q222 14 222 17 Q193 64 172 128 Q169 132 168 126
        M148 135 Q150 131 152 134 L135 191 Q130 194 131 189Z
        M141 159 Q224 92 161 166 Q184 151 196 148 Q199 150 194 152 Q167 168 150 184
        Q145 186 146 181 Q220 100 141 164Z" />
      <path d="M196 105 Q207 95 240 86 Q244 86 242 88 Q220 95 199 108 Q196 108 196 105
        M219 93 Q221 78 231 67 Q235 66 233 70 L224 92
        M230 91 Q236 92 229 101 C253 98 219 133 217 121 Q217 111 230 96 Q226 91 230 91
        M222 117 Q241 100 227 106Z
        M254 118 Q258 85 276 51 Q279 48 280 51 Q265 90 258 119 Q255 121 254 118
        M260 97 Q335 53 393 44 Q396 45 392 47 Q323 62 259 103
        M313 47 Q314 34 334 9 Q340 6 338 12 Q307 56 324 47 Q361 30 366 31
        Q369 31 367 34 Q344 43 323 53 Q314 55 313 47" />
      <path d="M307 94 Q327 78 342 78 Q357 78 325 111 Q365 89 332 126
        C397 68 549 14 487 89 C544 13 356 72 260 215 Q256 218 258 212
        Q278 175 341 108 L310 124 Q305 124 309 119 Q371 56 311 98Z" />
      <path d="M65 272 C148 203 348 128 448 149 C482 158 444 172 411 173
        Q409 172 412 171 C473 161 471 148 419 151
        C325 151 142 213 67 276 Q63 276 65 272" />
    </svg>
    : <svg role="img" aria-label={label} viewBox="0 0 568 211" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round">
      <path strokeWidth="3.3" d="M111 36 C50 48 39 127 144 90 C211 63 247 -4 199 13
        C151 30 122 164 43 196 C-15 220 3 145 92 140 C145 136 170 176 248 173
        C334 170 421 119 490 129 C530 136 528 162 505 170" />
      <path strokeWidth="3.5" d="M144 128 Q156 136 185 104 C161 142 186 127 203 105
        C180 143 217 111 224 101 L216 119 C267 68 216 136 255 109
        C263 103 276 84 284 96 C273 83 245 139 285 95 C268 121 295 116 310 99
        M318 64 C269 72 428 -37 371 52 L309 148
        M454 12 C419 26 341 104 342 86 C342 77 366 84 369 102 Q375 132 413 83
        C388 122 431 96 437 79 L428 99 Q467 54 446 95 Q478 62 465 89 Q461 103 491 90
        C546 66 587 93 535 121" />
      <path d="M420 72 L422 69" strokeWidth="4.4" />
    </svg>
}
