export function Footer() {
  return (
    <footer className="text-muted-foreground border-t py-6 text-xs print:hidden">
      <div className="mx-auto flex max-w-3xl flex-col gap-1.5 px-4 sm:flex-row sm:flex-wrap sm:gap-x-3">
        <span>AARAMBH 2027 team code AAR27-XJ9W-N5QA</span>
        <span className="hidden sm:inline">·</span>
        <span>Register data: MCA, public records</span>
        <span className="hidden sm:inline">·</span>
        <a href="https://github.com/ToukoUrsin/born-after" className="hover:text-foreground underline underline-offset-2">
          Source code
        </a>
        <span className="hidden sm:inline">·</span>
        <a href="/born-after-extension.zip" download className="hover:text-foreground underline underline-offset-2">
          Browser extension (zip): check a letter in your mail or ATS
        </a>
        <span className="hidden sm:inline">·</span>
        <a href="https://github.com/ToukoUrsin/born-after/tree/main/extension#readme" className="hover:text-foreground underline underline-offset-2">
          How to install it
        </a>
      </div>
    </footer>
  );
}
