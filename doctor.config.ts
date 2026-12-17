export default {
	rules: {
		// This project uses @ui-sdk/react/input's InputGroup (which wraps Input directly),
		// not shadcn's InputGroup/InputGroupInput composition.
		"react-doctor/shadcn-input-group-no-raw-controls": "off",
	},
};
