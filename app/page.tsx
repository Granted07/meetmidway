import MeetApp from "../components/MeetApp";

export default function Home() {
  return <MeetApp customAvailable={!!process.env.GOOGLE_MAPS_API_KEY?.trim()} />;
}
