export function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#EEF3FC] dark:bg-[#04070f] transition-colors duration-500"
    >
      <div
        className="animate-bloom-a absolute -top-[18%] -left-[16%] w-[72vw] h-[72vw] max-w-[820px] max-h-[820px] rounded-full opacity-75 dark:opacity-65 will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(34, 211, 238, 0.34) 0%, rgba(37, 99, 235, 0.24) 40%, transparent 72%)',
        }}
      />
      <div
        className="animate-bloom-b absolute top-[14%] -right-[22%] w-[78vw] h-[78vw] max-w-[880px] max-h-[880px] rounded-full opacity-70 dark:opacity-62 will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(139, 92, 246, 0.34) 0%, rgba(79, 70, 229, 0.22) 42%, transparent 72%)',
        }}
      />
      <div
        className="animate-bloom-c absolute -bottom-[24%] left-[10%] w-[82vw] h-[68vw] max-w-[920px] max-h-[660px] rounded-full opacity-75 dark:opacity-55 will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(6, 182, 212, 0.3) 0%, rgba(30, 64, 175, 0.2) 44%, transparent 74%)',
        }}
      />
      <div
        className="absolute inset-0 dark:opacity-0 transition-opacity duration-500"
        style={{
          background:
            'radial-gradient(ellipse at 50% 0%, rgba(255, 255, 255, 0.72), transparent 58%)',
        }}
      />
      <div
        className="absolute inset-0 opacity-0 dark:opacity-100 transition-opacity duration-500"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, transparent 28%, rgba(4, 7, 15, 0.78) 100%)',
        }}
      />
    </div>
  );
}
