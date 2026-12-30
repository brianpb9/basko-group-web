import React, { useState, useEffect } from 'react';

export default function SmartImage({ src, srcSet, fallback, alt, className, style, loading = 'lazy', fetchPriority }) {
  const [currentSrc, setCurrentSrc] = useState(src || fallback);

  useEffect(() => {
    setCurrentSrc(src || fallback);
  }, [src, fallback]);

  return (
    <img
      srcSet={currentSrc === src ? srcSet : undefined}
      sizes={srcSet ? '100vw' : undefined}
      src={currentSrc}
      alt={alt}
      className={className}
      style={style}
      loading={loading}
      decoding={loading === 'eager' ? 'sync' : 'async'}
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => {
        if (fallback && currentSrc !== fallback) {
          setCurrentSrc(fallback);
        }
      }}
    />
  );
}
