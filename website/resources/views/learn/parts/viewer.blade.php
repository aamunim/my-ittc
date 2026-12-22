{{-- A PDF read on the page: every page drawn when it comes near the screen. --}}
@include('learn.parts.pdf')
<div class="pdfbar" hidden><button type="button" class="btn line sm" data-zoom="-1" aria-label="{{ __('Smaller') }}">−</button><span data-at></span><button type="button" class="btn line sm" data-zoom="1" aria-label="{{ __('Larger') }}">+</button></div>
