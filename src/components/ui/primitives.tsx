"use client";

import React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export function RosterIQLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="28" height="28" rx="7" fill="#3F5E51" />
        <rect x="7.5" y="8" width="5" height="5" rx="1" fill="#FAF9F6" />
        <rect x="14" y="8" width="5" height="5" rx="1" fill="#C9D8D0" />
        <rect x="20.5" y="8" width="4" height="5" rx="1" fill="#8FA89C" />
        <rect x="7.5" y="14.5" width="5" height="5" rx="1" fill="#C9D8D0" />
        <rect x="14" y="14.5" width="5" height="5" rx="1" fill="#FAF9F6" />
        <rect x="20.5" y="14.5" width="4" height="5" rx="1" fill="#FAF9F6" />
        <path
          d="M8 23.5H17.5L21 20.5L24.5 23.5"
          stroke="#FAF9F6"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-[15px] font-semibold tracking-tight text-[#1E2421]">
            Roster<span className="text-[#3F5E51]">IQ</span>
          </div>
          <div className="truncate text-[10.5px] font-medium tracking-wide text-[#5C6460]">
            Continuity &amp; Workforce
          </div>
        </div>
      )}
    </div>
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-lg border border-[#E6E2D8] bg-white shadow-[0_1px_2px_rgba(30,36,33,0.03)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] px-4 py-3 sm:px-5",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h2 className={cn("text-sm font-semibold text-[#1E2421]", className)}>
      {children}
    </h2>
  );
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("p-4 sm:p-5", className)}>{children}</div>;
}

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

export function Button({
  variant = "primary",
  size = "md",
  className,
  disabled,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      "bg-[#3F5E51] text-white hover:bg-[#324C41] border border-transparent shadow-xs",
    secondary:
      "bg-[#F4F2ED] text-[#1E2421] hover:bg-[#E9E5DC] border border-[#E6E2D8]",
    outline:
      "bg-white text-[#1E2421] hover:bg-[#F7F5F0] border border-[#D5CFC2]",
    ghost: "bg-transparent text-[#454D49] hover:bg-[#F4F2ED] border border-transparent",
    danger:
      "bg-[#FDF0F0] text-[#A83232] hover:bg-[#F9E0E0] border border-[#EEC2C2]",
  };
  const sizes: Record<ButtonSize, string> = {
    sm: "h-8 px-2.5 text-xs gap-1.5",
    md: "h-9 px-3.5 text-sm gap-2",
  };
  return (
    <button
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center rounded-md font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F5E51] disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export type BadgeTone =
  | "neutral"
  | "sage"
  | "warn"
  | "critical"
  | "info"
  | "olive";

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<BadgeTone, string> = {
    neutral: "bg-[#F4F2ED] text-[#4C524E] border-[#E6E2D8]",
    sage: "bg-[#EBF1EE] text-[#2F4F42] border-[#C8D9D0]",
    warn: "bg-[#FEF6E6] text-[#9A5B13] border-[#F0D9A8]",
    critical: "bg-[#FDF0F0] text-[#A83232] border-[#EEC2C2]",
    info: "bg-[#EBF1F5] text-[#35546B] border-[#C8D8E4]",
    olive: "bg-[#F3F4E8] text-[#555C30] border-[#DCE0C4]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-md border border-[#D5CFC2] bg-white px-3 text-sm text-[#1E2421] placeholder:text-[#8A908C] focus:border-[#3F5E51] focus:outline-none focus:ring-1 focus:ring-[#3F5E51]",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-md border border-[#D5CFC2] bg-white px-2.5 text-sm text-[#1E2421] focus:border-[#3F5E51] focus:outline-none focus:ring-1 focus:ring-[#3F5E51]",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded-md border border-[#D5CFC2] bg-white p-2.5 text-sm text-[#1E2421] placeholder:text-[#8A908C] focus:border-[#3F5E51] focus:outline-none focus:ring-1 focus:ring-[#3F5E51]",
        className
      )}
      {...props}
    />
  );
}

export function FieldLabel({
  children,
  htmlFor,
}: {
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1 block text-xs font-medium text-[#4A524E]"
    >
      {children}
    </label>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 border-b border-[#E6E2D8] pb-4 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-[#1E2421] sm:text-2xl">
          {title}
        </h1>
        <p className="mt-1 text-sm text-[#5C6460]">{description}</p>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2421]/35 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          "max-h-[92vh] w-full overflow-y-auto rounded-lg border border-[#D5CFC2] bg-white shadow-xl",
          wide ? "max-w-3xl" : "max-w-xl"
        )}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#EFECE4] bg-white px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#1E2421]">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#5C6460]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1 text-[#5C6460] hover:bg-[#F4F2ED] hover:text-[#1E2421]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Banner({
  tone = "info",
  title,
  message,
  onDismiss,
}: {
  tone?: "sage" | "warn" | "critical" | "info";
  title?: string;
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    sage: "border-[#C8D9D0] bg-[#EBF1EE] text-[#2F4F42]",
    warn: "border-[#F0D9A8] bg-[#FEF6E6] text-[#8B5210]",
    critical: "border-[#EEC2C2] bg-[#FDF0F0] text-[#9A2D2D]",
    info: "border-[#D5CFC2] bg-[#F4F2ED] text-[#2B322F]",
  }[tone];
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 rounded-md border px-3.5 py-2.5 text-xs",
        styles
      )}
    >
      <div className="min-w-0">
        {title && <span className="font-semibold mr-1.5">{title}:</span>}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 opacity-70 hover:opacity-100"
          aria-label="Dismiss alert"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
