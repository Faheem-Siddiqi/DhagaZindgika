"use client";

// shadcn/ui Dialog composition, adapted for Dhaga. MIT (see THIRD_PARTY_NOTICES.txt).
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

export function DialogContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-50 bg-[#1b2b21]/50 backdrop-blur-sm" />
      <DialogPrimitive.Content
        className={cn(
          "dialog-content fixed left-1/2 top-1/2 z-50 flex w-[calc(100%_-_1rem)] max-w-xl max-h-[calc(100dvh_-_1rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-3xl border border-[#dbe3d2] bg-[#f1f4ea] text-[#293f34] shadow-2xl outline-none sm:w-[calc(100%_-_3rem)] sm:max-h-[calc(100dvh_-_3rem)]",
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-start justify-between gap-3 border-b border-[#dbe3d2] px-5 py-3 sm:px-6",
        className,
      )}
      {...props}
    />
  );
}
export function DialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "shrink-0 border-t border-[#dbe3d2] bg-[#f1f4ea] px-5 pt-2 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6",
        className,
      )}
      {...props}
    />
  );
}
