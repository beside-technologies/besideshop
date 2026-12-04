import React from 'react';
import { Link, LinkProps } from 'react-router-dom';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

const BASE_CLASSES =
  'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-brand hover:bg-brand-hover text-brand-ink border border-brand',
  secondary: 'bg-surface hover:bg-surface-soft text-ink border border-line-strong',
  ghost: 'bg-transparent hover:bg-surface-subtle text-ink border border-transparent',
};

export function buttonClasses(variant: ButtonVariant = 'primary', extra = ''): string {
  return `${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${extra}`.trim();
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}) => {
  return <button type={type} className={buttonClasses(variant, className)} {...props} />;
};

interface LinkButtonProps extends LinkProps {
  variant?: ButtonVariant;
}

export const LinkButton: React.FC<LinkButtonProps> = ({
  variant = 'primary',
  className = '',
  ...props
}) => {
  return <Link className={buttonClasses(variant, className)} {...props} />;
};
