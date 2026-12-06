import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CDS_EASING } from '../styles/cdsMotionPresets';

export type CdsButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'brand' | 'onContent' | 'outline';
export type CdsButtonSize = 'xxs' | 'xs' | 'sm' | 'md' | 'lg' | 'icon';

export type CdsButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: CdsButtonVariant;
	size?: CdsButtonSize;
	icon?: ReactNode;
	iconPosition?: 'left' | 'right';
	isLoading?: boolean;
	indicator?: ReactNode;
};

/**
 * CDS button adapted from open-claude-ui `CdsButton.tsx` (MIT).
 * Paint layer is separate from the hit target. Motion uses CSS + CDS_EASING
 * (no framer-motion). Inside a bordered card, prefer `secondary` / `ghost`
 * so the control does not add a second stroke.
 */
export const CdsButton = forwardRef<HTMLButtonElement, CdsButtonProps>(function CdsButton(
	{
		variant = 'secondary',
		size = 'md',
		icon,
		iconPosition = 'left',
		isLoading = false,
		indicator,
		disabled = false,
		children,
		className = '',
		type = 'button',
		style,
		...props
	},
	ref
) {
	const isIconOnly = size === 'icon' || (!children && !!icon);
	const classes = [
		'cds-btn',
		'cds-btn-squish',
		`cds-btn--${variant}`,
		`cds-btn--${size}`,
		isIconOnly ? 'cds-btn--icon-only' : '',
		isLoading ? 'is-loading' : '',
		className,
	]
		.filter(Boolean)
		.join(' ');

	return (
		<button
			ref={ref}
			type={type}
			disabled={disabled || isLoading}
			className={classes}
			data-cds="Button"
			data-variant={variant}
			data-size={size}
			style={{
				...style,
				['--cds-btn-ease' as string]: CDS_EASING.SHARP_PRESS,
				['--cds-btn-ease-out' as string]: CDS_EASING.EASE_OUT_EXPO,
			}}
			{...props}
		>
			<span className="cds-btn-paint" data-cds-part="paint" aria-hidden />
			<span className="cds-btn-content">
				{isLoading ? (
					<span className="cds-btn-spinner" aria-hidden />
				) : (
					icon &&
					iconPosition === 'left' && <span className="cds-btn-icon">{icon}</span>
				)}
				{children ? <span className="cds-btn-label">{children}</span> : null}
				{!isLoading && icon && iconPosition === 'right' && !isIconOnly ? (
					<span className="cds-btn-icon">{icon}</span>
				) : null}
				{indicator ? <span className="cds-btn-indicator">{indicator}</span> : null}
			</span>
		</button>
	);
});
