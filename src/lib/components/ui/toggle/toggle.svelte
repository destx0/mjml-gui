<script lang="ts" module>
	import { type VariantProps, tv } from "tailwind-variants";

	export const toggleVariants = tv({
		base: "inline-flex items-center justify-center gap-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors duration-(--ds-fast) hover:bg-(--ds-row-hover) hover:text-fg data-[state=on]:bg-(--ds-row-on) data-[state=on]:text-fg disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
		variants: {
			variant: {
				default: "",
				outline: "[box-shadow:var(--ds-btn-shadow)]",
			},
			size: {
				default: "h-(--ds-ctl) min-w-(--ds-ctl) px-2",
				sm: "h-(--ds-ctl-sm) min-w-(--ds-ctl-sm) px-2 text-2xs",
				lg: "h-(--ds-ctl-lg) min-w-(--ds-ctl-lg) px-2.5",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	});

	export type ToggleVariant = VariantProps<typeof toggleVariants>["variant"];
	export type ToggleSize = VariantProps<typeof toggleVariants>["size"];
	export type ToggleVariants = VariantProps<typeof toggleVariants>;
</script>

<script lang="ts">
	import { Toggle as TogglePrimitive } from "bits-ui";
	import { cn } from "$lib/utils.js";

	let {
		ref = $bindable(null),
		pressed = $bindable(false),
		class: className,
		size = "default",
		variant = "default",
		...restProps
	}: TogglePrimitive.RootProps & {
		variant?: ToggleVariant;
		size?: ToggleSize;
	} = $props();
</script>

<TogglePrimitive.Root
	bind:ref
	bind:pressed
	data-slot="toggle"
	class={cn(toggleVariants({ variant, size }), className)}
	{...restProps}
/>
