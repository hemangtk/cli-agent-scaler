document.addEventListener('DOMContentLoaded', function() {
	const navToggle = document.querySelector('header nav');
	const navLinks = document.querySelectorAll('header nav a');

	// Mobile nav toggle
	document.querySelector('header nav').addEventListener('click', function() {
		navToggle.classList.toggle('open');
	});

	// Smooth scrolling
	navLinks.forEach(function(link) {
		link.addEventListener('click', function(event) {
			event.preventDefault();
			const target = document.querySelector(link.getAttribute('href'));
			target.scrollIntoView({ behavior: 'smooth' });
		});
	});
});