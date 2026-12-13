import { createRoot } from 'react-dom/client'
import { Studio } from './studio/Studio'
import './studio/notebook.css'

const path = location.pathname.split('/')[1]
const locale = path === 'ko' || path === 'en' ? path : /^ko($|-)/i.test(navigator.language) ? 'ko' : 'en'

createRoot(document.getElementById('root')!).render(<Studio initialLocale={locale} />)
