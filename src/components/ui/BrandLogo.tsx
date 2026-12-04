import React from 'react';
import { useTheme } from '../../context/ThemeContext.tsx';

interface BrandLogoProps {
  variant?: 'auto' | 'light' | 'dark' | 'icon';
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ variant = 'auto', className = 'h-9 w-auto' }) => {
  const { resolvedTheme } = useTheme();

  let src = '/brand/besideshop-a-bag-light.svg';
  if (variant === 'icon') {
    src = '/brand/besideshop-a-bag-icon.svg';
  } else if (variant === 'dark' || (variant === 'auto' && resolvedTheme === 'dark')) {
    src = '/brand/besideshop-a-bag-dark.svg';
  }

  return (
    <img
      src={src}
      alt="BesideShop"
      className={className}
      decoding="async"
    />
  );
};
