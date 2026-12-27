export function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#FFFFFF] dark:bg-[#000000] transition-colors duration-500"
    >
      <div
        className="animate-bloom-a absolute -top-[20%] -left-[18%] w-[70vw] h-[70vw] max-w-[780px] max-h-[780px] rounded-full opacity-100 dark:opacity-100 will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(128, 128, 128, 0.055) 0%, transparent 68%)',
        }}
      />
      <div
        className="animate-bloom-b absolute top-[18%] -right-[22%] w-[72vw] h-[72vw] max-w-[800px] max-h-[800px] rounded-full opacity-100 dark:opacity-100 will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(128, 128, 128, 0.045) 0%, transparent 70%)',
        }}
      />
    </div>
  );
}
