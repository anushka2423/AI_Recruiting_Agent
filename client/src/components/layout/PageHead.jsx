export const PageHead = ({ over, title, lede, children }) => (
  <div className="phead">
    <div>
      <div className="overline">{over}</div>
      <div className="bar" />
      <h1>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </div>
    <div className="row">{children}</div>
  </div>
);
