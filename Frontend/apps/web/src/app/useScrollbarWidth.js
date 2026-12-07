import { useLayoutEffect } from 'react';

const scrollbarWidthProperty = '--site-scrollbar-width';

export function useScrollbarWidth() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const measure = document.createElement('div');
    measure.className = 'scrollbar-measure';
    document.body.append(measure);

    function updateWidth() {
      const width = measure.offsetWidth - measure.clientWidth;
      root.style.setProperty(scrollbarWidthProperty, `${width}px`);
    }

    updateWidth();
    const observer = window.ResizeObserver && new ResizeObserver(updateWidth);
    observer?.observe(measure);

    return () => {
      observer?.disconnect();
      measure.remove();
      root.style.removeProperty(scrollbarWidthProperty);
    };
  }, []);
}
