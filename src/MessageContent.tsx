import type { MessagePart } from './messages'

/** Frames are stored in the message itself, so thumbnails also survive history restoration. */
export default function MessageContent({ parts }: { parts: MessagePart[] }) {
  const images = parts.filter((part) => part.type === 'image_url')
  const text = parts.filter((part) => part.type === 'text')
  return <>
    {text.map((part, index) => <p key={index}>{part.text}</p>)}
    <div className={images.length > 1 ? 'message-frames' : 'message-single-image'}>
      {images.map((part, index) => <figure key={index}>
        <img className="message-image" src={part.image_url.url} alt={`提供给导师的画面 ${index + 1}`} />
        {images.length > 1 && <figcaption>画面 {index + 1}</figcaption>}
      </figure>)}
    </div>
  </>
}
