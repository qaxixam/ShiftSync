
import { redirect } from "next/navigation";

/** The proxy sends signed-out visitors on to /login, so signed-in ones can go straight to Today. */
export default function Home() {
  redirect("/today");
}
