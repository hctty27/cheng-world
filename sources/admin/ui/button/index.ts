import type { VariantProps } from "class-variance-authority"
import { cva } from "class-variance-authority"

export { default as Button } from "./Button.vue"

export const buttonVariants = cva("ui-button", {
  variants: {
    variant: { default: "primary", outline: "", ghost: "text-button", danger: "danger" },
    size: { default: "", icon: "icon-button" },
  },
  defaultVariants: { variant: "outline", size: "default" },
})

export type ButtonVariants = VariantProps<typeof buttonVariants>
