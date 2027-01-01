"use client";

import { useState } from "react";
import { ThumbsUp, ThumbsDown, Check } from "lucide-react";

interface FeedbackWidgetProps {
  toolName?: string;
}

export default function FeedbackWidget({ toolName = "Utility Tool" }: FeedbackWidgetProps) {
  const [voted, setVoted] = useState<"like" | "dislike" | null>(null);

  const mailtoBug = `mailto:contact@mene.app?subject=Mene Tools Bug Report - ${encodeURIComponent(toolName)}&body=Hi support team,%0A%0AI was using the ${encodeURIComponent(toolName)} tool and encountered the following issue:%0A%0A[Please describe the issue here...]`;
  const mailtoFeature = `mailto:contact@mene.app?subject=Mene Tools Feature Suggestion - ${encodeURIComponent(toolName)}&body=Hi support team,%0A%0AI would like to suggest a feature or improvement for the ${encodeURIComponent(toolName)} tool:%0A%0A[Describe your idea here...]`;

  if (voted) {
    return (
      <div className="flex flex-col space-y-1.5 pt-3 mt-3 border-t border-zinc-200/70 dark:border-zinc-800/80">
        <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>
            {voted === "like"
              ? "Thank you for your feedback."
              : "Feedback noted. Help us improve:"}
          </span>
        </div>
        {voted === "dislike" && (
          <div className="flex flex-wrap items-center gap-x-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <a href={mailtoBug} className="text-amber-600 dark:text-amber-400 hover:underline">
              Report a bug
            </a>
            <span>•</span>
            <a href={mailtoFeature} className="text-amber-600 dark:text-amber-400 hover:underline">
              Suggest a feature
            </a>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 pt-3 mt-3 border-t border-zinc-200/70 dark:border-zinc-800/80">
      <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">
        Was this helpful?
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setVoted("like")}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-amber-500/60 hover:text-amber-600 dark:hover:text-amber-400 transition-all cursor-pointer"
        >
          <ThumbsUp className="w-3 h-3" />
          <span>Yes</span>
        </button>
        <button
          type="button"
          onClick={() => setVoted("dislike")}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600 transition-all cursor-pointer"
        >
          <ThumbsDown className="w-3 h-3" />
          <span>No</span>
        </button>
      </div>
    </div>
  );
}
