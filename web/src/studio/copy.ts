import type { Provider } from '@inky/shared/types'

export const providerNames: Record<Provider, string> = { openai: 'OpenAI', gemini: 'Google Gemini', claude: 'Anthropic Claude' }

export const copy = {
  ko: {
    title: 'SignPen · 나만의 싸인',
    question: ['어떤 이름으로', '싸인을 만들까요?'],
    sample: '김하늘', example: '싸인 예시', signature: '나만의 싸인',
    script: '필기체', design: '디자인', ai: 'AI', mode: '싸인 방식',
    create: '만들기', save: '저장하기', change: '이름 바꾸기',
    previous: '이전', next: '다음', close: '닫기', retry: '다시 시도',
    invalid: "한글이나 영문으로 1~24자를 입력해 주세요. 띄어쓰기, -와 '는 글자 사이에만 쓸 수 있어요.",
    multilinePaste: '이름을 붙여넣기 전에 줄바꿈을 지워 주세요.',
    unavailable: '이 버전에서는 AI 기능을 사용할 수 없어요.',
    pick: '스타일 선택', neat: '단정하게', bold: '화려하게', cute: '귀엽게',
    aiCreate: 'AI로 만들기', left: '오늘 남은 횟수', reset: '다음 충전',
    consent: (ai: Provider) => ai === 'claude'
      ? `SignPen이 입력한 이름과 스타일을 ${providerNames[ai]}로 보내요. 생성 요청 후에는 실패해도 1회가 차감돼요.`
      : `SignPen이 이름에서 뽑은 초성이나 이니셜, 획의 모양과 스타일을 ${providerNames[ai]}로 보내요. 생성 요청 후에는 실패해도 1회가 차감돼요.`,
    english: '영문으로 쓰기', spelling: '영문 철자',
    spellingHint: '철자가 다르면 고쳐 주세요. 이 철자를 보내요.', spellingInvalid: '영문으로 1~24자를 입력해 주세요.',
    privacy: '개인정보와 보관 기간',
    retention: {
      openai: '획의 모양에서 이름을 짐작할 수도 있어요. 미국 등 해외에서 처리될 수 있어요. OpenAI는 안전 점검을 위해 입력과 결과를 일반적으로 최대 30일 보관할 수 있어요.',
      gemini: '획의 모양에서 이름을 짐작할 수도 있어요. 미국 등 해외에서 처리될 수 있어요. Google은 정책 위반을 확인하기 위해 입력과 결과를 일반적으로 55일 보관해요.',
      claude: '미국 등 해외에서 처리될 수 있어요. Anthropic은 입력과 결과를 일반적으로 30일 안에 삭제해요. 정책 위반 확인이나 법적 의무가 있으면 더 오래 보관할 수 있어요.',
    } as Record<Provider, string>,
    notStored: 'SignPen은 이름과 이미지를 저장하지 않아요.',
    checking: '사용 횟수를 확인하고 있어요.', drawing: 'AI가 싸인을 그리고 있어요…',
    gesture: { neat: '낮고 가볍게 이어 써요.', bold: '아래로 흐르는 획을 길게 빼요.', cute: '둥근 획이 통통 튀듯 이어져요.' },
    busy: '다른 요청이 진행 중이에요. 잠시 뒤 다시 시도해 주세요.',
    aiFailed: '완성하지 못했어요. 남은 횟수를 확인해 주세요.', changedDay: '날짜가 바뀌었어요. 다시 선택해 주세요.',
    changedProvider: 'AI 서비스가 바뀌었어요. 안내를 확인하고 다시 선택해 주세요.',
    back: '필기체로 돌아가기',
    loading: '글씨를 준비하고 있어요.',
    error: '글씨를 불러오지 못했어요.',
    reminder: '새로고침하면 이름과 싸인이 사라져요.',
    open: '이미지 열기',
    saving: '이미지를 준비하고 있어요.',
    failed: '저장하지 못했어요. 다시 시도해 주세요.',
  },
  en: {
    title: 'SignPen · Your Signature',
    question: ['WHAT NAME SHOULD', 'I SIGN FOR YOU?'],
    sample: 'Luna Kim', example: 'EXAMPLE SIGNATURE', signature: 'YOUR SIGNATURE',
    script: 'SCRIPT', design: 'DESIGN', ai: 'AI', mode: 'Signature style',
    create: 'CREATE', save: 'SAVE', change: 'CHANGE NAME',
    previous: 'PREVIOUS', next: 'NEXT', close: 'CLOSE', retry: 'RETRY',
    invalid: 'Enter 1–24 Korean or English letters and separators. Use spaces, hyphens or apostrophes only between letters.',
    multilinePaste: 'Remove line breaks before pasting the name.',
    unavailable: 'AI is unavailable in this version.',
    pick: 'CHOOSE STYLE', neat: 'Neat', bold: 'Bold', cute: 'Cute',
    aiCreate: 'CREATE WITH AI', left: 'Attempts left today', reset: 'Resets at',
    consent: (ai: Provider) => ai === 'claude'
      ? `SignPen sends the name you entered and the style to ${providerNames[ai]}. Each submitted attempt counts, even if it fails.`
      : `SignPen uses your name to send initials, stroke directions and style to ${providerNames[ai]}. Each submitted attempt counts, even if it fails.`,
    english: 'Write in English letters', spelling: 'English spelling',
    spellingHint: 'Fix the spelling if needed. This spelling is sent.', spellingInvalid: 'Enter 1–24 English letters.',
    privacy: 'Privacy and retention',
    retention: {
      openai: 'Stroke shapes may reveal your name. OpenAI may process data abroad, including in the US, and generally retain inputs and results for up to 30 days for safety.',
      gemini: 'Stroke shapes may reveal your name. Google may process data abroad, including in the US, and generally retains inputs and results for 55 days to check for policy violations.',
      claude: 'Anthropic may process data abroad, including in the US, and generally deletes inputs and results within 30 days. It may keep them longer to enforce its policies or comply with the law.',
    } as Record<Provider, string>,
    notStored: 'SignPen does not store names or images.',
    checking: 'Checking availability…', drawing: 'Drawing your signature…',
    gesture: { neat: 'Light strokes glide along a low line.', bold: 'A long stroke sweeps below the letters.', cute: 'Rounded strokes bounce up and down.' },
    busy: 'Another request is in progress. Try again shortly.',
    aiFailed: 'Couldn’t finish. Check your remaining attempts.', changedDay: 'A new day has started. Choose again.',
    changedProvider: 'The AI service has changed. Review the notice and choose again.',
    back: 'BACK TO SCRIPT',
    loading: 'Preparing the lettering…',
    error: 'Couldn’t load the lettering.',
    reminder: 'Refreshing clears your name and signatures.',
    open: 'OPEN IMAGE',
    saving: 'Preparing the image…',
    failed: 'Couldn’t save the image. Please try again.',
  },
}

export type Copy = typeof copy.en
