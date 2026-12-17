import { createToaster } from "@ui-sdk/react/toast"

// One toaster for the whole site, so any part can report something, like a
// copy, through `notify` / `toast`. `Toasts` renders it once, at the root.
const notify = createToaster()
const toast = notify

export { createToaster, notify, toast }
