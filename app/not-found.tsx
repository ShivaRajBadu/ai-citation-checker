import { Top } from '../components/Top.tsx'

export default function NotFound() {
  return <><Top home={false} />
    <main className="column narrow">
      <h1>This page isn’t here</h1>
      <p className="quiet">The link may be incomplete, or the person who shared it may have turned it off.</p>
    </main></>
}
