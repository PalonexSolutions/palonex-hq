import Markdown from "react-markdown";

export function ArticleMarkdown({ body }: { body: string }) {
  return <div className="insight-prose">
    <Markdown skipHtml disallowedElements={["img", "h1"]} unwrapDisallowed>{body}</Markdown>
  </div>;
}
