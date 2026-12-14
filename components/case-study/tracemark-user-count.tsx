import { getTracemarkUsers } from "@/lib/tracemark-users";

/** The live total of Tracemark users across the Chrome Web Store and Firefox Add-ons. */
export async function TracemarkUserCount() {
  const { chrome, firefox, total } = await getTracemarkUsers();
  return (
    <p>
      Tracemark currently has a total of{" "}
      <strong>{total.toLocaleString("en-US")} users</strong> (
      {chrome.toLocaleString("en-US")} on Chrome,{" "}
      {firefox.toLocaleString("en-US")} on Firefox).
    </p>
  );
}
