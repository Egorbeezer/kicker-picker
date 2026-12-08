import React from 'react';

/**
 * Логотип приложения («кикер пикер») шрифтом Unbounded
 * с двумя контрастными словами, в стиле Brand из gym-gym-app.
 */
export const Brand: React.FC<{ className?: string }> = ({ className }) => {
  return (
    <span className={className ? `brand ${className}` : 'brand'}>
      <span className="brand-kicker">кикер</span>
      <svg
        className="brand-mark"
        viewBox="19 1 26 62"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M 32 3 C 35.2 3 36.6 5.8 36.6 8.8 C 36.6 11.4 35.6 13.2 35 14.2 C 34.8 14.8 35 15.6 35.5 16.1 L 40.5 18 C 41.5 18.5 42 19.8 42 21.5 L 42 27.5 C 42 29.8 41.2 31.6 40 32.8 L 39.2 35 C 39.2 37.5 38.9 39.5 38.4 41.2 L 36.9 46.8 L 36.4 50.8 L 37.1 51.3 C 37.5 51.6 37.7 52.1 37.7 52.8 L 37.7 59.5 C 37.7 60.3 37.1 61 36.3 61 L 27.7 61 C 26.9 61 26.3 60.3 26.3 59.5 L 26.3 52.8 C 26.3 52.1 26.5 51.6 26.9 51.3 L 27.6 50.8 L 27.1 46.8 L 25.6 41.2 C 25.1 39.5 24.8 37.5 24.8 35 L 24 32.8 C 22.8 31.6 22 29.8 22 27.5 L 22 21.5 C 22 19.8 22.5 18.5 23.5 18 L 28.5 16.1 C 29 15.6 29.2 14.8 29 14.2 C 28.4 13.2 27.4 11.4 27.4 8.8 C 27.4 5.8 28.8 3 32 3 Z"
          fill="#9FE870"
          stroke="#000000"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <span className="brand-picker">пикер</span>
    </span>
  );
};
