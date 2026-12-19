/** Shared by the server layout (inline boot script) and the client theme store. Must not be a client module. */
export const THEME_STORAGE_KEY = "evently-theme";

/** Runs before React hydrates (inlined in <head>) so the page never flashes the wrong theme. */
export const themeBootScript = `(function(){try{var p=JSON.parse(localStorage.getItem('${THEME_STORAGE_KEY}')||'{}');var t=p.theme||'violet';var m=p.mode||'system';var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var h=document.documentElement;h.setAttribute('data-theme',t);if(d){h.classList.add('dark')}else{h.classList.remove('dark')}}catch(e){}})();`;
