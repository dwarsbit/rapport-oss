/** Whether the phone has a connection, as the system says, for `useSyncExternalStore`. */
export const isOnline = () => navigator.onLine;

export const subscribeOnline = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};
