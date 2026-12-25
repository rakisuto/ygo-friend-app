/** 文章の中の URL を、押せるリンクにして出す */
export default function LinkText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s、。「」()()]+)/g).map((part, i) =>
        i % 2 === 1 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>{part}</a>
        ) : part
      )}
    </>
  );
}
