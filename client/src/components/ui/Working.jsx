export const Working = ({ children }) => <div className="work" role="status"><span className="spin" />{children}</div>;
export const Empty = ({ title, children }) => <div className="empty">{title && <b>{title}<br /></b>}{children}</div>;
export const QueryState = ({ query, children }) => {
  if (query.isLoading) return <Working>Loading…</Working>;
  if (query.isError) return <div className="card err" role="alert">{query.error.message}</div>;
  return children(query.data);
};
