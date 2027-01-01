import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main id="main-content" className="home-main flex items-center justify-center">
        <div className="empty-results w-full max-w-md">
          <Compass size={34} />
          <span className="eyebrow">404 • Page not found</span>
          <h1 className="text-2xl font-display font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Let’s get you back to the toolkit.
          </h1>
          <p>This page doesn’t exist, or the tool moved to a new path.</p>
          <Link href="/" className="primary-button mt-2">
            Explore all tools <ArrowRight size={15} />
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
