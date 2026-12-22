{{-- The home page's reviews: cards that swipe on a phone and move with arrows on a computer. --}}
<div class="slider">
    <div class="slider-top">
        <h2>{{ $title }}</h2>
        <x-to name="reviews_button" class="end" :href="route('people', 'reviews')"/>
        <span class="turns" hidden>
            <button type="button" data-by="-1" aria-label="{{ __('Previous') }}"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
            <button type="button" data-by="1" aria-label="{{ __('Next') }}"><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
        </span>
        @if ($reviewCount)<p class="rated"><x-score :n="$average"/> <b>{{ $rating }}</b> {{ trans_choice('From :count trainee review|From :count trainee reviews', $reviewCount, ['count' => App\Support\Local::digits($reviewCount)]) }}</p>@endif
        <x-under name="reviews_text"/>
    </div>
    <div class="rail" role="group" aria-label="{{ $title }}" tabindex="0" data-reel>
        @foreach ($reviews as $review)<x-review :review="$review" :limit="150"/>@endforeach
    </div>
    <div class="along" aria-hidden="true" hidden><i></i></div>
</div>
@include('parts.viewer')
