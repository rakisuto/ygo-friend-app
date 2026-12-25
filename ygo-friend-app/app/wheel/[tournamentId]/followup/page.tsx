import { redirect } from 'next/navigation';

/** 以前の「続けて抽選」のページ。ルーレットの画面でそのまま回せるようにしたので、開いた人を移す */
export default function OldFollowUpPage({ params }: { params: { tournamentId: string } }) {
  redirect(`/wheel/${encodeURIComponent(params.tournamentId)}?operate=1`);
}
