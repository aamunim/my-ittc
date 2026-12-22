<x-slider :title="$title" name="reviews" :href="route('people', 'reviews')">
    <x-slot:top>
        @if ($reviewCount)<p class="rated"><x-score :n="$average"/> <b>{{ $rating }}</b> {{ trans_choice('From :count trainee review|From :count trainee reviews', $reviewCount, ['count' => App\Support\Local::digits($reviewCount)]) }}</p>@endif
    </x-slot:top>
    @foreach ($reviews as $review)<x-review :review="$review" :limit="150"/>@endforeach
</x-slider>
