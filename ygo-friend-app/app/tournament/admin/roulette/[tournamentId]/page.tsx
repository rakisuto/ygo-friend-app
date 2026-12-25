import { redirect } from 'next/navigation';

/** 以前の「縛りルール抽選」の画面。抽選はルーレットにまとめたので、ブックマークなどから来た人を移す */
export default function OldRouletteAdminPage({ params }: { params: { tournamentId: string } }) {
  redirect(`/wheel/${encodeURIComponent(params.tournamentId)}?operate=1`);
}
