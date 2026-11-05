type Props = {
  size?: "sm" | "lg";
};

export function BrandMark({ size = "sm" }: Props) {
  return (
    <div className={`brand-mark brand-mark-${size}`}>
      <img
        className="brand-flower"
        src="/brand-flower.png"
        alt=""
        width={size === "lg" ? 40 : 22}
        height={size === "lg" ? 40 : 22}
        aria-hidden
      />
      <span className="brand-wordmark">
        Forget me not<span className="brand-e">(e)</span>
      </span>
    </div>
  );
}
