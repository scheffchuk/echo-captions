import { Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle } from "@ui-sdk/react/toast"
import { notify } from "@/components/ui/toast"

function Toasts() {
  return (
    <ToastRegion toaster={notify} data-kit="toast-region">
      {() => (
        <Toast data-kit="toast">
          <div data-kit="toast-text">
            <ToastTitle data-kit="toast-title" />
            <ToastDescription data-kit="toast-description" />
          </div>
          <ToastAction data-kit="button" data-tone="secondary" />
        </Toast>
      )}
    </ToastRegion>
  )
}

export { Toasts }
