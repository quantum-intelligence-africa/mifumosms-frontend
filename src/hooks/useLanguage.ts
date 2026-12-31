import { useContext } from 'react';
import { LanguageContext, englishReady, loadEnglish } from '@/contexts/LanguageContext';

/**
 * The app's language and text. The English text is a separate file: if it has not arrived yet this
 * waits for it (the nearest <Suspense> shows its fallback), so a screen never shows raw text keys.
 */
export function useLanguage() {
	const context = useContext(LanguageContext);
	if (!context) {
		throw new Error("useLanguage must be used within LanguageProvider");
	}
	if (!englishReady()) {
		throw loadEnglish();
	}
	return context;
}

/**
 * Same as useLanguage() but never waits. Only for code that sits above the page (providers) and uses
 * text later, in response to events; `t` returns the real text as soon as it has loaded.
 */
export function useLanguageNoWait() {
	const context = useContext(LanguageContext);
	if (!context) {
		throw new Error("useLanguageNoWait must be used within LanguageProvider");
	}
	return context;
}
