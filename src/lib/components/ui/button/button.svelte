<script lang="ts" module>
	import { type VariantProps, tv } from "tailwind-variants";
	import { cn, type WithElementRef } from "$lib/utils.js";
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from "svelte/elements";

	/**
	 * Only layout, and the paint of the two kinds without a ground of their own:
	 * `[data-slot="button"][data-variant]` gives the others theirs
	 * (src/ui/designSystem.ts), so every Look has it.
	 */
	export const buttonVariants = tv({
		base: "inline-flex shrink-0 items-center justify-center gap-1 text-xs font-medium whitespace-nowrap select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
		variants: {
			variant: {
				// The header finds a page's main action by this class (ui/headerCss.ts).
				default: "bg-primary",
				outline: "",
				secondary: "",
				ghost: "rounded-md transition-colors duration-(--ds-fast) hover:bg-(--ds-row-hover) hover:text-fg aria-expanded:bg-(--ds-row-on) aria-expanded:text-fg aria-pressed:bg-(--ds-row-on) aria-pressed:text-fg",
				destructive: "rounded-md bg-(--ds-btn) text-danger transition-colors duration-(--ds-fast) [box-shadow:var(--ds-btn-shadow)] hover:bg-danger/15",
				link: "rounded-md text-primary underline-offset-4 hover:underline",
			},
			size: {
				default: "h-(--ds-ctl) px-2 [&_svg:not([class*='size-'])]:size-3.5",
				xs: "h-(--ds-ctl-sm) px-1.5 text-3xs [&_svg:not([class*='size-'])]:size-3",
				sm: "h-(--ds-ctl-sm) px-2 [&_svg:not([class*='size-'])]:size-3",
				lg: "h-(--ds-ctl-lg) px-2.5 [&_svg:not([class*='size-'])]:size-4",
				icon: "size-(--ds-ctl) [&_svg:not([class*='size-'])]:size-3.5",
				"icon-sm": "size-(--ds-ctl-sm) [&_svg:not([class*='size-'])]:size-3",
				"icon-lg": "size-(--ds-ctl-lg) [&_svg:not([class*='size-'])]:size-4",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>["variant"];
	export type ButtonSize = VariantProps<typeof buttonVariants>["size"];

	export type ButtonProps = WithElementRef<HTMLButtonAttributes> &
		WithElementRef<HTMLAnchorAttributes> & {
			variant?: ButtonVariant;
			size?: ButtonSize;
		};
</script>

<script lang="ts">
	let {
		class: className,
		variant = "default",
		size = "default",
		ref = $bindable(null),
		href = undefined,
		type = "button",
		disabled,
		children,
		...restProps
	}: ButtonProps = $props();
</script>

{#if href}
	<a
		bind:this={ref}
		data-slot="button"
		data-variant={variant}
		data-size={size}
		class={cn(buttonVariants({ variant, size }), className)}
		href={disabled ? undefined : href}
		aria-disabled={disabled}
		role={disabled ? "link" : undefined}
		tabindex={disabled ? -1 : undefined}
		{...restProps}
	>
		{@render children?.()}
	</a>
{:else}
	<button
		bind:this={ref}
		data-slot="button"
		data-variant={variant}
		data-size={size}
		class={cn(buttonVariants({ variant, size }), className)}
		{type}
		{disabled}
		{...restProps}
	>
		{@render children?.()}
	</button>
{/if}
