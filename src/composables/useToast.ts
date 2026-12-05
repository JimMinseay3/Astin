import { ref } from "vue";

export type ToastType = "success" | "error" | "warning" | "info";

export interface ToastItem {
  id: number;
  type: ToastType;
  title: string;
  description?: string;
}

const toasts = ref<ToastItem[]>([]);
let seed = 1;

export function useToast() {
  const push = (type: ToastType, title: string, description?: string, duration = 3200) => {
    const id = seed++;
    toasts.value.push({ id, type, title, description });
    if (duration > 0) {
      setTimeout(() => {
        dismiss(id);
      }, duration);
    }
    return id;
  };

  const dismiss = (id: number) => {
    const idx = toasts.value.findIndex((t) => t.id === id);
    if (idx > -1) {
      toasts.value.splice(idx, 1);
    }
  };

  return {
    toasts,
    dismiss,
    success: (title: string, description?: string) => push("success", title, description),
    error: (title: string, description?: string) => push("error", title, description, 4500),
    warning: (title: string, description?: string) => push("warning", title, description, 4000),
    info: (title: string, description?: string) => push("info", title, description),
  };
}
