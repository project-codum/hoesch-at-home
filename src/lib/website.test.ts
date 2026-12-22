import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SliderCarousel from '../components/SliderCarousel';
import { getStrings } from '../i18n';

describe('Hoesch static website', () => {
  it('renders the localized language switch for both variants', () => {
    expect(getStrings('de').home.navLanguageToggleLabel).toBe('EN');
    expect(getStrings('en').home.navLanguageToggleLabel).toBe('DE');
  });

  it('renders slides through Flowbite with their accessibility labels', () => {
    const slides = [
      { src: '/first.webp', width: 640, height: 480, alt: 'First room' },
      { src: '/second.webp', width: 640, height: 480, alt: 'Second room' },
    ];
    const html = renderToStaticMarkup(createElement(SliderCarousel, { slides }));
    for (const slide of slides) {
      expect(html).toContain(`alt="${slide.alt}"`);
      expect(html).toContain(`src="${slide.src}"`);
    }
  });

  it('omits empty carousels', () => {
    expect(renderToStaticMarkup(createElement(SliderCarousel, { slides: [] }))).toBe('');
  });
});
