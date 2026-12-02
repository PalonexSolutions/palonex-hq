"use client";

export default function ConnectError({reset}:{reset:()=>void}) {
  return <section className="shell content-page"><h1>Connect is temporarily unavailable</h1>
    <p role="alert">Check your saved requests before retrying a submission.</p>
    <button className="button" onClick={reset}>Try again</button></section>;
}
