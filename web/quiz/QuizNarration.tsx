import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { Phrases } from "../../src/quiz/i18n";

export function QuizNarration({ clip, words }: { clip?: string; words: Phrases }) {
  const audio = useRef<HTMLAudioElement>(null);
  const requestedSource = useRef("");
  const [enabled, setEnabled] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const play = useCallback(() => {
    const player = audio.current;
    if (!player || !player.hasAttribute("src")) return;

    requestedSource.current = player.src;
    setUnavailable(false);
    player.currentTime = 0;
    void player.play().catch((error: DOMException) => {
      // Changing clips or turning narration off can interrupt a pending play request.
      if (error.name !== "AbortError") setUnavailable(true);
    });
  }, []);

  useLayoutEffect(() => {
    if (!clip) {
      audio.current?.pause();
      requestedSource.current = "";
    } else if (enabled && requestedSource.current !== audio.current?.src) {
      play();
    }
  }, [clip, enabled, play]);

  return (
    <div className="quiz-narration">
      <audio
        ref={audio}
        src={clip && `${import.meta.env.BASE_URL}quiz/${clip}.mp3`}
        preload="none"
      />
      <button
        type="button"
        aria-pressed={enabled}
        onClick={() => {
          if (enabled) audio.current?.pause();
          else play();
          setEnabled(!enabled);
        }}
      >
        {words.voiceover} <span aria-hidden="true">{enabled ? words.on : words.off}</span>
      </button>
      {enabled && clip && (
        <button type="button" onClick={play}>
          {words.replay}
        </button>
      )}
      {enabled && !clip && <p role="status">{words.voiceUnavailable}</p>}
      {enabled && clip && unavailable && <p role="status">{words.voiceFailed}</p>}
    </div>
  );
}
