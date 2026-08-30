// Deliberately inert. This page is reachable by anyone who guesses the
// deployment URL, so it says nothing about the configuration and reads nothing
// from the environment.

export const dynamic = "force-static";

export default function Home() {
  return (
    <main style={{ maxWidth: 480, padding: "48px 24px", textAlign: "center" }}>
      <h1 style={{ fontSize: 24, margin: "0 0 12px" }}>Apple Queue</h1>
      <p style={{ margin: "0 0 20px", color: "#98a1b1" }}>
        This is a private Apple Queue backend. The API needs a key; there is
        nothing to see here.
      </p>
      <p style={{ margin: 0 }}>
        <a href="https://applequeue.erinskidds.com" style={{ color: "#7cb0ff" }}>
          What is Apple Queue?
        </a>
      </p>
    </main>
  );
}
