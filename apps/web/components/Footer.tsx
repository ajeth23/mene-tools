import Link from "next/link";

export default function Footer() {
  return (
    <footer className="workspace-footer">
      <div className="workspace-footer-inner">
        <p>© 2027 Mene Tools • Client-side browser utilities</p>
        <div className="workspace-footer-links">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="https://mene.app" target="_blank" rel="noopener noreferrer">
            Mene ↗
          </a>
          <a href="mailto:contact@mene.app">Contact</a>
        </div>
      </div>
    </footer>
  );
}
