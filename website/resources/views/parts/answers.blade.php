<div class="answers">
    @foreach ($faqs as $faq)
        <details @if ($loop->first) open @endif>
            <summary>{{ $faq->title }}</summary>
            <div class="prose">{!! App\Support\Html::show($faq->body) !!}</div>
        </details>
    @endforeach
</div>
